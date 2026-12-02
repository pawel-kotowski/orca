/** Window background images the person picked from disk (main: user-theme-backgrounds.ts). */

export type UserThemeBackgroundKind = 'png' | 'jpg' | 'webp' | 'gif'

export type UserThemeBackgroundImage = {
  name: string
  kind: UserThemeBackgroundKind
  bytes: Uint8Array
}

export type UserThemeBackgroundSize = 'cover' | 'contain' | 'tile'
export type UserThemeBackgroundPosition = 'center' | 'top' | 'bottom' | 'left' | 'right'

/** The choice, kept in settings (`nativeChatAppearance.themeBackground`). */
export type UserThemeBackgroundChoice = {
  name: string
  opacity: number
  size: UserThemeBackgroundSize
  position: UserThemeBackgroundPosition
}

const NAME = /^[0-9a-f]{16}\.(png|jpg|webp|gif)$/

export function isUserThemeBackgroundName(value: unknown): value is string {
  return typeof value === 'string' && NAME.test(value)
}

export const USER_THEME_BACKGROUND_MIME: Record<UserThemeBackgroundKind, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif'
}

/** The image kind from its first bytes, never from the file name. */
export function userThemeBackgroundKind(bytes: Uint8Array): UserThemeBackgroundKind | null {
  const at = (index: number): number => bytes[index] ?? -1
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) {
    return 'png'
  }
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) {
    return 'jpg'
  }
  if (at(0) === 0x47 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x38) {
    return 'gif'
  }
  const riff = at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46 && at(3) === 0x46
  const webp = at(8) === 0x57 && at(9) === 0x45 && at(10) === 0x42 && at(11) === 0x50
  return riff && webp ? 'webp' : null
}

const SIZES: readonly UserThemeBackgroundSize[] = ['cover', 'contain', 'tile']
const POSITIONS: readonly UserThemeBackgroundPosition[] = [
  'center',
  'top',
  'bottom',
  'left',
  'right'
]

/** Which theme mode a choice belongs to: the app paints the one matching its light or dark look. */
export type UserThemeBackgroundMode = 'dark' | 'light'

/**
 * Where each mode's choice is kept in `nativeChatAppearance`. The dark one keeps the key the single
 * choice used before 2026-12-01, so an image picked then stays. A light key that is absent means
 * "same as dark" (what that single choice did); `null` there means the light theme's own.
 */
export const USER_THEME_BACKGROUND_KEYS: Record<UserThemeBackgroundMode, string> = {
  dark: 'themeBackground',
  light: 'themeBackgroundLight'
}

/** Per-plugin-theme overrides (`nativeChatAppearance.themeBackgroundByTheme[themeId]`). */
export const USER_THEME_BACKGROUND_BY_THEME_KEY = 'themeBackgroundByTheme'

export type UserThemeBackgroundTarget = {
  themeId?: string | null
  /** True when the active plugin theme ships its own background image/video. */
  hasPluginBackground?: boolean
}

function readByThemeRecord(appearance: unknown): Record<string, unknown> | null {
  if (!appearance || typeof appearance !== 'object') {
    return null
  }
  const raw = (appearance as Record<string, unknown>)[USER_THEME_BACKGROUND_BY_THEME_KEY]
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null
}

function parseChoice(value: unknown): UserThemeBackgroundChoice | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const raw = value as Record<string, unknown>
  if (!isUserThemeBackgroundName(raw.name)) {
    return null
  }
  const opacity =
    typeof raw.opacity === 'number' && raw.opacity >= 0 && raw.opacity <= 1 ? raw.opacity : 0.6
  return {
    name: raw.name,
    opacity,
    size: SIZES.includes(raw.size as UserThemeBackgroundSize)
      ? (raw.size as UserThemeBackgroundSize)
      : 'cover',
    position: POSITIONS.includes(raw.position as UserThemeBackgroundPosition)
      ? (raw.position as UserThemeBackgroundPosition)
      : 'center'
  }
}

/** True while the light mode has no choice of its own and shows the dark one. */
export function userThemeBackgroundLightFollowsDark(appearance: unknown): boolean {
  return !(
    appearance &&
    typeof appearance === 'object' &&
    USER_THEME_BACKGROUND_KEYS.light in appearance &&
    (appearance as Record<string, unknown>)[USER_THEME_BACKGROUND_KEYS.light] !== undefined
  )
}

/** The saved choice for one mode, or null when there is none or it is unreadable. */
export function readUserThemeBackgroundChoice(
  appearance: unknown,
  mode: UserThemeBackgroundMode = 'dark'
): UserThemeBackgroundChoice | null {
  if (!appearance || typeof appearance !== 'object') {
    return null
  }
  const record = appearance as Record<string, unknown>
  const key =
    mode === 'light' && !userThemeBackgroundLightFollowsDark(appearance)
      ? USER_THEME_BACKGROUND_KEYS.light
      : USER_THEME_BACKGROUND_KEYS.dark
  return parseChoice(record[key])
}

/**
 * The appearance with one mode's choice replaced (`null` = the theme's own). Changing the dark
 * choice while the light one still follows it first pins the light one to what it showed, so a
 * change to one mode never moves the other.
 */
export function withUserThemeBackgroundChoice(
  appearance: Record<string, unknown> | undefined,
  mode: UserThemeBackgroundMode,
  choice: UserThemeBackgroundChoice | null
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...appearance }
  if (mode === 'dark' && userThemeBackgroundLightFollowsDark(appearance)) {
    next[USER_THEME_BACKGROUND_KEYS.light] = readUserThemeBackgroundChoice(appearance, 'light')
  }
  const key = USER_THEME_BACKGROUND_KEYS[mode]
  if (choice) {
    next[key] = choice
  } else if (mode === 'light') {
    next[key] = null
  } else {
    delete next[key]
  }
  return next
}

/**
 * The saved choice for one mode and active theme: an explicit per-theme override wins first; a
 * plugin theme that ships its own background keeps it instead of inheriting another theme's mode
 * image; themes without one fall back to the mode's choice.
 */
export function readUserThemeBackgroundChoiceForTheme(
  appearance: unknown,
  mode: UserThemeBackgroundMode = 'dark',
  target?: UserThemeBackgroundTarget
): UserThemeBackgroundChoice | null {
  const themeId = target?.themeId?.trim() || null
  if (themeId) {
    const byTheme = readByThemeRecord(appearance)
    if (byTheme && themeId in byTheme) {
      return parseChoice(byTheme[themeId])
    }
  }
  if (target?.hasPluginBackground) {
    return null
  }
  return readUserThemeBackgroundChoice(appearance, mode)
}

/**
 * Replaces the active theme's background override (`null` = the theme's own). Themes that ship
 * their own background keep any override scoped to their own ID so picking one never leaks onto
 * other themes in the same mode.
 */
export function withUserThemeBackgroundChoiceForTheme(
  appearance: Record<string, unknown> | undefined,
  mode: UserThemeBackgroundMode,
  choice: UserThemeBackgroundChoice | null,
  target?: UserThemeBackgroundTarget
): Record<string, unknown> {
  const themeId = target?.themeId?.trim() || null
  if (themeId && target?.hasPluginBackground) {
    const next: Record<string, unknown> = { ...appearance }
    const byTheme: Record<string, unknown> = { ...readByThemeRecord(appearance) }
    if (choice) {
      byTheme[themeId] = choice
    } else {
      delete byTheme[themeId]
    }
    if (Object.keys(byTheme).length > 0) {
      next[USER_THEME_BACKGROUND_BY_THEME_KEY] = byTheme
    } else {
      delete next[USER_THEME_BACKGROUND_BY_THEME_KEY]
    }
    return next
  }
  const next = withUserThemeBackgroundChoice(appearance, mode, choice)
  if (themeId) {
    const existing = readByThemeRecord(next)
    if (existing && themeId in existing) {
      const byTheme: Record<string, unknown> = { ...existing }
      delete byTheme[themeId]
      if (Object.keys(byTheme).length > 0) {
        next[USER_THEME_BACKGROUND_BY_THEME_KEY] = byTheme
      } else {
        delete next[USER_THEME_BACKGROUND_BY_THEME_KEY]
      }
    }
  }
  return next
}

/** Clears a removed image name from both mode slots and any per-theme overrides. */
export function withoutUserThemeBackgroundImageName(
  appearance: Record<string, unknown> | undefined,
  name: string
): Record<string, unknown> {
  let next: Record<string, unknown> | undefined = appearance
  // Why light first: it may still follow the dark choice; clearing dark first would pin it to the
  // removed image.
  for (const mode of ['light', 'dark'] as const) {
    if (readUserThemeBackgroundChoice(next, mode)?.name === name) {
      next = withUserThemeBackgroundChoice(next, mode, null)
    }
  }
  const existing = readByThemeRecord(next)
  if (existing) {
    const byTheme: Record<string, unknown> = { ...existing }
    let changed = false
    for (const [themeId, value] of Object.entries(byTheme)) {
      if (parseChoice(value)?.name === name) {
        delete byTheme[themeId]
        changed = true
      }
    }
    if (changed) {
      next = { ...next }
      if (Object.keys(byTheme).length > 0) {
        next[USER_THEME_BACKGROUND_BY_THEME_KEY] = byTheme
      } else {
        delete next[USER_THEME_BACKGROUND_BY_THEME_KEY]
      }
    }
  }
  return next ?? {}
}

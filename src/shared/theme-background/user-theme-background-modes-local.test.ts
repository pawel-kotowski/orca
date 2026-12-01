import { describe, expect, it } from 'vitest'
import {
  readUserThemeBackgroundChoice,
  userThemeBackgroundLightFollowsDark,
  withUserThemeBackgroundChoice,
  type UserThemeBackgroundChoice
} from './user-theme-background'

const river: UserThemeBackgroundChoice = {
  name: '859f6e0c6880a9d1.jpg',
  opacity: 0.6,
  size: 'cover',
  position: 'center'
}
const snow: UserThemeBackgroundChoice = {
  name: '23ac5a073a9db16f.jpg',
  opacity: 0.3,
  size: 'contain',
  position: 'top'
}

describe('a background image per light and dark theme', () => {
  it('shows a choice saved before the split in both modes', () => {
    const saved = { fontSize: 14, themeBackground: river }
    expect(readUserThemeBackgroundChoice(saved, 'dark')).toEqual(river)
    expect(readUserThemeBackgroundChoice(saved, 'light')).toEqual(river)
    expect(userThemeBackgroundLightFollowsDark(saved)).toBe(true)
  })

  it('keeps the two modes apart once one is set', () => {
    const saved = withUserThemeBackgroundChoice({ themeBackground: river }, 'light', snow)
    expect(readUserThemeBackgroundChoice(saved, 'dark')).toEqual(river)
    expect(readUserThemeBackgroundChoice(saved, 'light')).toEqual(snow)
  })

  it('clears one mode to its theme’s own without touching the other', () => {
    const lightCleared = withUserThemeBackgroundChoice({ themeBackground: river }, 'light', null)
    expect(readUserThemeBackgroundChoice(lightCleared, 'light')).toBeNull()
    expect(readUserThemeBackgroundChoice(lightCleared, 'dark')).toEqual(river)

    const darkCleared = withUserThemeBackgroundChoice({ themeBackground: river }, 'dark', null)
    expect(readUserThemeBackgroundChoice(darkCleared, 'dark')).toBeNull()
    // The light mode showed the same image and keeps it.
    expect(readUserThemeBackgroundChoice(darkCleared, 'light')).toEqual(river)
  })

  it('does not move the light image when the dark one changes', () => {
    const saved = withUserThemeBackgroundChoice({ themeBackground: river }, 'dark', snow)
    expect(readUserThemeBackgroundChoice(saved, 'dark')).toEqual(snow)
    expect(readUserThemeBackgroundChoice(saved, 'light')).toEqual(river)
  })

  it('keeps other chat appearance keys', () => {
    const saved = withUserThemeBackgroundChoice({ fontSize: 14 }, 'light', snow)
    expect(saved.fontSize).toBe(14)
    expect(readUserThemeBackgroundChoice(saved, 'dark')).toBeNull()
    expect(readUserThemeBackgroundChoice(saved, 'light')).toEqual(snow)
  })

  it('reads nothing from an empty or unreadable appearance', () => {
    expect(readUserThemeBackgroundChoice(undefined, 'light')).toBeNull()
    expect(
      readUserThemeBackgroundChoice({ themeBackgroundLight: { name: 'x' } }, 'light')
    ).toBeNull()
  })
})

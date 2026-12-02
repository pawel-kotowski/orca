import { describe, expect, it } from 'vitest'
import {
  readUserThemeBackgroundChoice,
  readUserThemeBackgroundChoiceForTheme,
  userThemeBackgroundLightFollowsDark,
  withUserThemeBackgroundChoice,
  withUserThemeBackgroundChoiceForTheme,
  withoutUserThemeBackgroundImageName,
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

  it('lets themes with their own plugin background keep it instead of inheriting the mode image', () => {
    const saved = { themeBackground: river }
    // Dusk (no plugin background) inherits the dark mode user image.
    expect(
      readUserThemeBackgroundChoiceForTheme(saved, 'dark', {
        themeId: 'plugin:stablyai.orca-dusk-ember/dusk',
        hasPluginBackground: false
      })
    ).toEqual(river)
    // Dusk Brown (has its own plugin background) resolves to null so its own background paints.
    expect(
      readUserThemeBackgroundChoiceForTheme(saved, 'dark', {
        themeId: 'plugin:local.dusk-variants/dusk-brown',
        hasPluginBackground: true
      })
    ).toBeNull()
  })

  it('scopes explicit overrides on themes with their own background and cleans them on removal', () => {
    const brown = { themeId: 'plugin:local.dusk-variants/dusk-brown', hasPluginBackground: true }
    const green = { themeId: 'plugin:local.dusk-variants/dusk-green', hasPluginBackground: true }
    const dusk = { themeId: 'plugin:stablyai.orca-dusk-ember/dusk', hasPluginBackground: false }

    const overridden = withUserThemeBackgroundChoiceForTheme(
      { themeBackground: river },
      'dark',
      snow,
      brown
    )
    expect(readUserThemeBackgroundChoiceForTheme(overridden, 'dark', brown)).toEqual(snow)
    expect(readUserThemeBackgroundChoiceForTheme(overridden, 'dark', green)).toBeNull()
    expect(readUserThemeBackgroundChoiceForTheme(overridden, 'dark', dusk)).toEqual(river)

    const cleared = withUserThemeBackgroundChoiceForTheme(overridden, 'dark', null, brown)
    expect(readUserThemeBackgroundChoiceForTheme(cleared, 'dark', brown)).toBeNull()
    expect(cleared.themeBackgroundByTheme).toBeUndefined()

    const removed = withoutUserThemeBackgroundImageName(overridden, snow.name)
    expect(readUserThemeBackgroundChoiceForTheme(removed, 'dark', brown)).toBeNull()
    expect(readUserThemeBackgroundChoiceForTheme(removed, 'dark', dusk)).toEqual(river)
  })
})
